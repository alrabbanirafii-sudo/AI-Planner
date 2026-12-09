import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ENC_PREFIX = "enc:v1:";
const MASTER_KEY_PATH = path.join(process.cwd(), "data", ".master.key");

let cachedKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedKey) return cachedKey;

  const envKey = process.env.APP_ENCRYPTION_KEY?.trim();
  if (envKey) {
    cachedKey = crypto.createHash("sha256").update(envKey).digest();
    return cachedKey;
  }

  const dataDir = path.dirname(MASTER_KEY_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (fs.existsSync(MASTER_KEY_PATH)) {
    const rawHex = fs.readFileSync(MASTER_KEY_PATH, "utf8").trim();
    if (/^[0-9a-f]{64}$/i.test(rawHex)) {
      cachedKey = Buffer.from(rawHex, "hex");
      return cachedKey;
    }
  }

  const generated = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_PATH, generated.toString("hex"), {
    encoding: "utf8",
    mode: 0o600,
  });
  cachedKey = generated;
  return cachedKey;
}

export function isEncryptedSecret(value: string): boolean {
  return typeof value === "string" && value.startsWith(ENC_PREFIX);
}

export function encryptSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (!trimmed) return "";
  if (isEncryptedSecret(trimmed)) return trimmed;

  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptSecret(stored: string): string {
  const trimmed = stored.trim();
  if (!trimmed) return "";
  if (!isEncryptedSecret(trimmed)) return trimmed;

  const parts = trimmed.slice(ENC_PREFIX.length).split(":");
  if (parts.length !== 3) return "";

  const [ivHex, tagHex, dataHex] = parts;
  try {
    const key = getMasterKey();
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const data = Buffer.from(dataHex, "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}
