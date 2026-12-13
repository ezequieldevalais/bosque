// tests only: node:fs / pngjs without installing type packages
declare module 'pngjs';
declare module 'node:fs' { const fs: any; export default fs; }
declare module 'qrcode'
