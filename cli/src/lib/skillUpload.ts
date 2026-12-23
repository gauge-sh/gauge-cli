import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, isAbsolute, join, resolve } from "node:path";
import { skillHandleSchema } from "@withgauge/api-schemas/skills";
import { create, list } from "tar";
import { CliError } from "./client";

const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024 - 64 * 1024;
const MAX_FOLDER_BYTES = 256 * 1024 * 1024;
const MAX_FILES = 20_000;

/** Never part of a skill, so left out of a folder upload. */
const LEFT_OUT = new Set([
  ".git",
  ".github",
  ".hg",
  ".svn",
  ".gauge",
  "node_modules",
  "__pycache__",
  ".DS_Store",
  "Thumbs.db",
]);

const SECRET_NAMES = [
  /^\.env(rc|\..+)?$/,
  /\.(env|pem|key|p12|pfx)$/,
  /^\.(npmrc|pypirc|netrc|git-credentials|aws|ssh)$/,
  /^id_(rsa|dsa|ecdsa|ed25519)$/,
];
const isSecretName = (name: string) =>
  !/\.(example|sample|template)$/i.test(name) &&
  SECRET_NAMES.some((pattern) => pattern.test(name.toLowerCase()));

export type SkillUpload = {
  fileName: string;
  bytes: Uint8Array<ArrayBuffer>;
  fileCount: number;
  /** What the user sees: a folder's files, or the archive as it is on disk. */
  size: number;
  leftOut: string[];
};

/** Only the spelling decides, never what is on disk, so a GitHub reference
 *  means the same thing in every directory. */
export function isLocalSkillPath(reference: string): boolean {
  return (
    isAbsolute(reference) ||
    /^\.{1,2}(?:[\\/]|$)/.test(reference) ||
    /^~(?:[\\/]|$)/.test(reference)
  );
}

/** For a reference read as GitHub that also names something on disk. */
export function localPathHint(reference: string): string | undefined {
  return existsSync(reference)
    ? `To upload the local ${reference}, run \`gauge skills add ./${reference}\`.`
    : undefined;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  return kib < 1024
    ? `${kib.toFixed(1)} KiB`
    : `${(kib / 1024).toFixed(1)} MiB`;
}

export async function readSkillUpload(
  reference: string,
  name: string | undefined,
): Promise<SkillUpload> {
  const path = resolve(reference.replace(/^~(?=[\\/]|$)/, homedir()));
  const info = await stat(path).catch(() => undefined);
  if (!info) throw new CliError("usage", `No such file or folder: ${reference}`);
  if (info.isDirectory()) return packFolder(path, reference, name);
  if (info.isFile() && /\.(zip|tar\.gz|tgz)$/i.test(path))
    return readArchive(path, reference, info.size);
  throw new CliError(
    "usage",
    `${reference} is not a skill folder, .zip, or .tar.gz`,
    basename(path) === "SKILL.md"
      ? { hint: "Pass the folder that contains it." }
      : undefined,
  );
}

async function packFolder(
  root: string,
  reference: string,
  name: string | undefined,
): Promise<SkillUpload> {
  const { files, leftOut } = await walk(root);
  if (!files.includes("SKILL.md"))
    throw new CliError("usage", `${reference} has no SKILL.md`, {
      hint: leftOut.includes("SKILL.md (symbolic link)")
        ? "SKILL.md is a symbolic link, and links are not uploaded. Replace it with the file."
        : "Pass the folder that directly contains SKILL.md.",
    });
  refuseSecrets(reference, files);
  const nested = files.filter((file) =>
    files.includes(".claude-plugin/plugin.json")
      ? file.endsWith("/SKILL.md")
      : /^skills\/[^/]+\/SKILL\.md$/.test(file),
  );
  if (nested.length > 0)
    throw new CliError(
      "usage",
      `${reference} holds other skills too: ${summarize(nested)}`,
      { hint: "Add each skill's own folder." },
    );
  const folder = basename(root);
  if (name === undefined && !skillHandleSchema.safeParse(folder).success)
    throw new CliError(
      "usage",
      `The folder name "${folder}" can't be used as the skill's name`,
      {
        hint: "Pass --as <name>, using letters, digits, dots, dashes and underscores.",
      },
    );

  let size = 0;
  for (const file of files) {
    size += (await stat(join(root, file))).size;
    if (size > MAX_FOLDER_BYTES)
      throw new CliError(
        "usage",
        `${reference} is over ${formatSize(MAX_FOLDER_BYTES)}`,
      );
  }
  const chunks: Buffer[] = [];
  let packed = 0;
  // `./` keeps a file called `@name` from being read as an archive to include.
  const archive = create(
    {
      cwd: root,
      gzip: true,
      portable: true,
      noMtime: true,
      noDirRecurse: true,
      strict: true,
    },
    files.map((file) => `./${file}`),
  );
  for await (const chunk of archive) {
    packed += chunk.length;
    if (packed > MAX_ARCHIVE_BYTES)
      throw new CliError(
        "usage",
        `${reference} is over ${formatSize(MAX_ARCHIVE_BYTES)} once compressed, the most an upload can be`,
      );
    chunks.push(chunk);
  }
  return {
    fileName: `${folder || "skill"}.tar.gz`,
    bytes: new Uint8Array(Buffer.concat(chunks)),
    fileCount: files.length,
    size,
    leftOut,
  };
}

async function walk(
  root: string,
): Promise<{ files: string[]; leftOut: string[] }> {
  const files: string[] = [];
  const leftOut: string[] = [];
  const visit = async (directory: string) => {
    for (const entry of await readdir(join(root, directory), {
      withFileTypes: true,
    })) {
      const path = directory ? `${directory}/${entry.name}` : entry.name;
      if (LEFT_OUT.has(entry.name)) leftOut.push(path);
      else if (entry.isSymbolicLink()) leftOut.push(`${path} (symbolic link)`);
      else if (entry.isDirectory()) await visit(path);
      else if (entry.isFile()) files.push(path);
      else leftOut.push(`${path} (not a regular file)`);
      if (files.length > MAX_FILES)
        throw new CliError(
          "usage",
          `The folder holds more than ${MAX_FILES} files`,
        );
    }
  };
  await visit("");
  return { files: files.sort(), leftOut: leftOut.sort() };
}

async function readArchive(
  path: string,
  reference: string,
  size: number,
): Promise<SkillUpload> {
  if (size > MAX_ARCHIVE_BYTES)
    throw new CliError(
      "usage",
      `${reference} is ${formatSize(size)}. Archives can be up to ${formatSize(MAX_ARCHIVE_BYTES)}.`,
    );
  const bytes = await readFile(path);
  const files = (
    bytes.subarray(0, 2).toString("latin1") === "PK"
      ? zipNames(bytes)
      : tarNames(bytes)
  ).map((file) => file.replace(/^(?:\.\/+)+/, ""));
  if (files.length === 0)
    throw new CliError(
      "usage",
      `${reference} holds no files, or is not a .zip or .tar.gz`,
    );
  refuseSecrets(
    reference,
    files.filter((file) => !file.split("/").some((part) => LEFT_OUT.has(part))),
  );
  return {
    fileName: basename(path),
    bytes: new Uint8Array(bytes),
    fileCount: files.length,
    size,
    leftOut: [],
  };
}

function tarNames(bytes: Buffer): string[] {
  const names: string[] = [];
  const parser = list({
    sync: true,
    onReadEntry: (entry) => {
      if (entry.type === "File" || entry.type === "OldFile")
        names.push(entry.path);
    },
  });
  try {
    parser.end(bytes);
  } catch {
    return [];
  }
  return names;
}

/** The names in a zip's central directory; empty when it can't be read. */
function zipNames(bytes: Buffer): string[] {
  const end = bytes.lastIndexOf("PK\x05\x06", undefined, "latin1");
  if (end < 0 || end + 22 > bytes.length) return [];
  const names: string[] = [];
  let offset = bytes.readUInt32LE(end + 16);
  for (let i = bytes.readUInt16LE(end + 10); i > 0; i--) {
    if (
      offset + 46 > bytes.length ||
      bytes.toString("latin1", offset, offset + 4) !== "PK\x01\x02"
    )
      return [];
    const length = bytes.readUInt16LE(offset + 28);
    const name = bytes.toString("utf8", offset + 46, offset + 46 + length);
    if (!name.endsWith("/")) names.push(name);
    offset +=
      46 +
      length +
      bytes.readUInt16LE(offset + 30) +
      bytes.readUInt16LE(offset + 32);
  }
  return names;
}

function refuseSecrets(reference: string, files: string[]) {
  const secrets = files.filter((file) => file.split("/").some(isSecretName));
  if (secrets.length > 0)
    throw new CliError(
      "usage",
      `${reference} was not uploaded because these files may hold secrets: ${summarize(secrets)}`,
      { hint: "Remove or rename them, then try again." },
    );
}

export function summarize(items: string[]): string {
  const shown = items.slice(0, 10).join(", ");
  return items.length > 10 ? `${shown} and ${items.length - 10} more` : shown;
}
