/**
 * Dynamic additions to app.json. The server presets live in
 * src/lib/serverPresets.ts; `defaultServerUrl` is only the initial value of the
 * login form.
 */
module.exports = ({ config }) => {
  return {
    ...config,
    extra: {
      ...(config.extra ?? {}),
      defaultServerUrl: process.env.PAPERLESS_DEFAULT_URL || 'https://paperless.pi',
    },
  };
};
