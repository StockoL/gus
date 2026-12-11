/** The app's version from package.json, put in by Vite at build time (vite.config.ts → define). */
declare const __APP_VERSION__: string;

/** The commit and time this build was made (vite.config.ts → buildId). Shown in Settings and the testing tools. */
declare const __GUS_BUILD__: string;

/** Which deployment this build is for (vite.config.ts → deploymentKind). Read it through src/config/deployment.ts. */
declare const __GUS_DEPLOYMENT__: 'development' | 'test' | 'production';
