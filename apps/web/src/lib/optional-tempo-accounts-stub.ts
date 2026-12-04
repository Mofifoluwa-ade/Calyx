// Calyx uses standard EVM accounts through Reown AppKit. The optional
// Tempo-native connector is not registered, so its optional package is stubbed.
export const Provider = {
  create(): never {
    throw new Error('The Tempo-native account connector is not enabled in Calyx.');
  },
};
