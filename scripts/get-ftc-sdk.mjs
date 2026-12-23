// Fetches the two parts of FIRST's robot SDK that exported Java is compiled against,
// from Maven Central, into .cache/ftc-sdk. Only their class files are kept.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

export const SDK_VERSION = '12.0.0';
const SOURCE = 'https://repo1.maven.org/maven2/org/firstinspires/ftc';
/** SHA-256 of each file, so a changed or damaged download is not used. */
const PARTS = {
  RobotCore: '9962d23f3c17de03f93ae7509ddab7a92fdccd9acdcf9d7bf9d3de0b5f0ee3eb',
  Hardware: 'aac18059bb25bcd839c2ecd58b1cd3a320a9deec7515ab1182fc0b02b9b19613',
};
const folder = join(dirname(dirname(fileURLToPath(import.meta.url))), '.cache', 'ftc-sdk', SDK_VERSION);

/** The jar files, or null when they have not been fetched. */
export function sdkJars() {
  const jars = Object.keys(PARTS).map((name) => join(folder, `${name}.jar`));
  return jars.every((jar) => existsSync(jar)) ? jars : null;
}

/** Reads one file out of a zip, which is what an .aar is. */
function unzip(zip, wanted) {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const [method, size, nameLength, extra, comment, start] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    if (zip.toString('utf8', at + 46, at + 46 + nameLength) === wanted) {
      const data = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
      const raw = zip.subarray(data, data + size);
      return method === 0 ? raw : inflateRawSync(raw);
    }
    at += 46 + nameLength + extra + comment;
  }
  throw new Error(`No ${wanted} inside`);
}

export async function fetchSdk() {
  if (sdkJars()) return sdkJars();
  mkdirSync(folder, { recursive: true });
  for (const [name, expected] of Object.entries(PARTS)) {
    const url = `${SOURCE}/${name}/${SDK_VERSION}/${name}-${SDK_VERSION}.aar`;
    const reply = await fetch(url);
    if (!reply.ok) throw new Error(`${url} answered ${reply.status}`);
    const file = Buffer.from(await reply.arrayBuffer());
    const found = createHash('sha256').update(file).digest('hex');
    if (found !== expected) throw new Error(`${name} is not the file that was checked before. Its SHA-256 is ${found}.`);
    const part = join(folder, `${name}.part`);
    writeFileSync(part, unzip(file, 'classes.jar'));
    renameSync(part, join(folder, `${name}.jar`));
    console.log(`Fetched ${name} ${SDK_VERSION}, ${(file.length / 1e6).toFixed(1)} MB.`);
  }
  return sdkJars();
}

if (process.argv[1] && readFileSync(process.argv[1]).equals(readFileSync(fileURLToPath(import.meta.url)))) {
  if (process.argv.includes('--remove')) rmSync(folder, { recursive: true, force: true });
  else {
    const already = sdkJars();
    await fetchSdk();
    console.log(already ? 'The SDK files are already here.' : 'Done.');
  }
}
