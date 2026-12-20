/** `insertar.html` se incrusta en el bundle como texto (esbuild `--loader:.html=text`). */
declare module '*.html' {
  const contenido: string;
  export default contenido;
}

/** `plantilla-obras.csv` se incrusta igual (esbuild `--loader:.csv=text`). */
declare module '*.csv' {
  const contenido: string;
  export default contenido;
}
