const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'node_modules/*', 'scripts/*', 'src/**/*.generated.ts'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    // tests assert colour values of theme helpers
    ignores: ['src/theme/**', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^#([0-9a-fA-F]{3,8})$/]',
          message:
            'Hex-Farbliterale sind nur in src/theme/ erlaubt. Bitte semantische Tokens oder Helfer aus src/theme/colorUtils verwenden.',
        },
        {
          selector: 'Literal[value=/rgba?\\s*\\(/i]',
          message:
            'rgb()/rgba()-Literale sind nur in src/theme/ erlaubt. Bitte semantische Tokens verwenden.',
        },
        {
          selector: 'TemplateElement[value.raw=/rgba?\\s*\\(|#[0-9a-fA-F]{6}\\b/i]',
          message:
            'Farben in Template-Strings sind nur in src/theme/ erlaubt. Bitte hexWithAlpha()/mixHex() aus src/theme verwenden.',
        },
      ],
    },
  },
]);
