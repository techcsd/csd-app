// scripts/lib/producto.mjs — EK3 — producto Android (csd | chat) para build-apk / aab / release-apk.
//
//   --producto csd|chat   (default csd; csd se comporta EXACTAMENTE como antes)
//
// Gradle: 1ª dimensión de flavor `producto` → tasks assemble<Csd|Chat><Prod|Dev>ApkRelease,
// bundle<Csd|Chat><Prod|Dev>PlayRelease. Outputs: outputs/apk/<producto><Env>Apk/release/
// app-<producto>-<env>-apk-release.apk (la ruta cambió respecto a antes de EK3, el NOMBRE
// publicado de csd NO: csd-app-<ver>.apk). Chat: csd-chat-<ver>-<env>.apk.
//
// Registro de versiones (app_versiones): csd usa plataforma 'movil' (sin cambios); chat usa
// plataforma 'movil_chat' para no tocar NINGUNA consulta existente de csd (ver
// sql-para-sgc/2026-12-18-ek3-app-versiones-producto.sql).
export function resolverProducto(argv) {
  const i = argv.indexOf('--producto');
  const v = i === -1 ? 'csd' : argv[i + 1];
  if (v !== 'csd' && v !== 'chat') {
    console.error(`\n🔴 --producto inválido ("${v}"): usa csd | chat (default csd).\n`);
    process.exit(1);
  }
  return v;
}

export function infoProducto(producto, entorno, version) {
  const P = producto[0].toUpperCase() + producto.slice(1); // 'Csd' | 'Chat'
  const E = entorno[0].toUpperCase() + entorno.slice(1);   // 'Dev' | 'Prod'
  const chat = producto === 'chat';
  return {
    producto,
    P,
    E,
    chat,
    taskApk: `assemble${P}${E}ApkRelease`,
    taskAab: `bundle${P}${E}PlayRelease`,
    apkPath: `android/app/build/outputs/apk/${producto}${E}Apk/release/app-${producto}-${entorno}-apk-release.apk`,
    aabPath: `android/app/build/outputs/bundle/${producto}${E}PlayRelease/app-${producto}-${entorno}-play-release.aab`,
    mergedManifestDir: `android/app/build/intermediates/merged_manifests/${producto}${E}PlayRelease`,
    applicationId: chat
      ? `com.constructorasd.csdchat${entorno === 'dev' ? '.dev' : ''}`
      : `com.constructorasd.csdapp${entorno === 'dev' ? '.dev' : ''}`,
    plataforma: chat ? 'movil_chat' : 'movil',
    // Nombres en el bucket / dist-store. csd: SIN CAMBIOS.
    bucketVersionado: chat ? `csd-chat-${version}-${entorno}.apk` : `csd-app-${version}.apk`,
    bucketLatest: chat ? 'csd-chat-latest.apk' : 'csd-app-latest.apk',
    versionJson: chat ? 'version-chat.json' : 'version.json',
    aabSalida: chat
      ? `dist-store/csd-chat-${version}${entorno === 'dev' ? '-dev' : ''}-play.aab`
      : `dist-store/csd-app-${version}${entorno === 'dev' ? '-dev' : ''}-play.aab`,
    apkSalidaLocal: chat ? `dist-store/csd-chat-${version}-${entorno}.apk` : null,
  };
}
