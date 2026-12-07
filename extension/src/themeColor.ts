// A theme colour id: words joined by "." (`charts.red`, `terminal.ansiMagenta`, `foreground`). A
// well-formed unknown id draws the default colour; a hex code is not an id. Used for a project
// status's colour (projectLook.ts) and a divider's (projectOrder.ts).
const colorId = /^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)*$/;

export function isColorId(text: string): boolean {
  return colorId.test(text);
}
