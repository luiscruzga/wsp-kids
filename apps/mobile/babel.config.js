// Same as Expo's default, plus one React Compiler option:
// a `// eslint-disable-next-line react-hooks/exhaustive-deps` no longer makes the compiler skip the whole component
// (effects keep the deps they declare). Skipped components re-render their whole subtree on every change, which made
// games and calls stutter on Android. A suppressed `rules-of-hooks` still opts the component out.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: [['babel-preset-expo', { 'react-compiler': { eslintSuppressionRules: ['react-hooks/rules-of-hooks'] } }]],
  };
};
