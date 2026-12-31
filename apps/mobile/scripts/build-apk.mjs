/**
 * Costruisce l'APK di Prisma: `pnpm --filter @prisma-app/mobile apk` (aggiungi `--debug` per le prove).
 * Usa l'Android SDK e il JDK 21 già installati. La chiave di firma sta fuori dal repository, in
 * `~/.prisma-android`: si crea la prima volta e va conservata, perché Android accetta un
 * aggiornamento solo se è firmato con la stessa chiave.
 */
import { execFileSync, execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const windows = process.platform === 'win32';
const debug = process.argv.includes('--debug');

function findSdk() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk'),
  ];
  const found = candidates.find((dir) => dir && existsSync(join(dir, 'platforms')));
  if (!found) throw new Error('Android SDK non trovato: imposta ANDROID_HOME');
  return found;
}

function findJdk() {
  const base = join(process.env.ProgramFiles ?? '', 'Android', 'openjdk');
  const installed = existsSync(base) ? readdirSync(base).map((name) => join(base, name)) : [];
  const java = windows ? 'java.exe' : 'java';
  const found = [process.env.JAVA_HOME, ...installed].find(
    (dir) => dir && existsSync(join(dir, 'bin', java)),
  );
  if (!found) throw new Error('JDK 21 non trovato: imposta JAVA_HOME');
  return found;
}

function signingFile(jdk) {
  const dir = join(homedir(), '.prisma-android');
  const file = join(dir, 'firma.properties');
  if (existsSync(file)) return file;
  mkdirSync(dir, { recursive: true });
  const keystore = join(dir, 'prisma.p12');
  if (existsSync(keystore)) throw new Error(`Chiave senza password: manca ${file}`);
  const password = randomBytes(24).toString('hex');
  execFileSync(
    join(jdk, 'bin', windows ? 'keytool.exe' : 'keytool'),
    // La password passa dall'ambiente, non dalla riga di comando.
    ['-genkeypair', '-keystore', keystore, '-storetype', 'PKCS12', '-alias', 'prisma']
      .concat(['-keyalg', 'RSA', '-keysize', '4096', '-validity', '10000', '-dname', 'CN=Prisma'])
      .concat(['-storepass:env', 'PRISMA_KEY_PASSWORD']),
    { env: { ...process.env, PRISMA_KEY_PASSWORD: password }, stdio: 'inherit' },
  );
  const path = keystore.replaceAll('\\', '/');
  writeFileSync(file, `storeFile=${path}\nalias=prisma\npassword=${password}\n`, { mode: 0o600 });
  console.log(`Creata la chiave di firma in ${dir}: conservane una copia.`);
  return file;
}

// Su Windows npx e gradlew sono script .cmd/.bat: servono la shell e una riga sola (argomenti fissi).
const run = (command, args, options = {}) =>
  execSync([command, ...args].join(' '), { cwd: root, stdio: 'inherit', ...options });

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const [major, minor, patch] = version.split('.').map(Number);
const jdk = findJdk();
const env = {
  ...process.env,
  ANDROID_HOME: findSdk(),
  JAVA_HOME: jdk,
  PRISMA_VERSION_NAME: version,
  PRISMA_VERSION_CODE: String(major * 1_000_000 + minor * 1_000 + patch),
  ...(debug ? {} : { PRISMA_ANDROID_SIGNING: signingFile(jdk) }),
};

run('npx', ['vite', 'build']);
run('npx', ['cap', 'sync', 'android']);
run(windows ? '.\\gradlew.bat' : './gradlew', [debug ? 'assembleDebug' : 'assembleRelease'], {
  cwd: join(root, 'android'),
  env,
});

const type = debug ? 'debug' : 'release';
const target = join(root, 'release', debug ? 'Prisma-debug.apk' : 'Prisma.apk');
mkdirSync(join(root, 'release'), { recursive: true });
copyFileSync(join(root, `android/app/build/outputs/apk/${type}/app-${type}.apk`), target);
console.log(`APK pronto: ${target}`);
