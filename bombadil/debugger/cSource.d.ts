// C sources imported as text (`with { type: 'text' }`) by programs.ts.
declare module '*.c' {
  const source: string;
  export default source;
}
