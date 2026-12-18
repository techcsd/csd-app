import type { CapacitorConfig } from '@capacitor/cli';

// BU1 F2 — la config de Capacitor conoce el entorno vía SGC_ENV (lo fija
// build-apk.mjs --env). En dev el appId lleva sufijo `.dev` (instala junto al de
// prod) y el nombre es "CSD App DEV". `cap sync` escribe esta config en el proyecto
// Android antes de `assemble<Env>Release`.
const isDev = process.env.SGC_ENV === 'dev';
// EK3 — producto Android (csd | chat), fijado por build-apk/aab/release con --producto
// (default csd). `cap sync` copia esta config a assets/ (compartido por ambos productos);
// el applicationId REAL lo fija build.gradle (flavor), esto solo mantiene la config coherente.
const isChat = process.env.SGC_PRODUCTO === 'chat';

const config: CapacitorConfig = {
  appId: isChat
    ? (isDev ? 'com.constructorasd.csdchat.dev' : 'com.constructorasd.csdchat')
    : (isDev ? 'com.constructorasd.csdapp.dev' : 'com.constructorasd.csdapp'),
  appName: isChat ? (isDev ? 'CSD Chat DEV' : 'CSD Chat') : (isDev ? 'CSD App DEV' : 'CSD App'),
  // Angular's application builder emits the browser bundle here.
  webDir: 'dist/csd-app/browser',
  android: {
    // CI6 — allowMixedContent=false: el informe previo al lanzamiento de Play
    // marca el contenido mixto como señal de inseguridad. Todo el tráfico de la
    // app es HTTPS (Supabase, Vercel, edges); no hay ninguna URL http:// (grep=0).
    allowMixedContent: false,
  },
};

export default config;
