module.exports = Object.fromEntries([
  ["Geist", "Arial"],
  ["Geist Mono", "Courier New"],
].map(([family, fallback]) => {
  const request = new URL("https://fonts.googleapis.com/css2");
  // Next usa el separador de ejes literal que espera la API de Google Fonts.
  request.search = `family=${family.replaceAll(" ", "+")}:wght@100..900&display=swap`;
  return [request.href, `@font-face { font-family: '${family}'; src: local('${fallback}'); font-weight: 100 900; }`];
}));
