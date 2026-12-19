/** `insertar.html` se incrusta en el bundle como texto (esbuild `--loader:.html=text`). */
declare module '*.html' {
  const contenido: string;
  export default contenido;
}
