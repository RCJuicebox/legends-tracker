/// <reference types="electron-vite/node" />

/** A file's text, built into the bundle (Vite's `?raw`): CHANGELOG.md for the What's new window. */
declare module '*?raw' {
  const text: string
  export default text
}
