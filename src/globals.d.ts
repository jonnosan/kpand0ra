/** Set by the build (vite.config.ts). */
declare const __VERSION__: string;
declare module "*.png?inline" {
  const url: string;
  export default url;
}
