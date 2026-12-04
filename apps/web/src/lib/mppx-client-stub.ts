// Intentionally empty compatibility shim for an optional Base Account payment
// module. Calyx disables the Base Account connector; it does not use MPP.
export const Mppx = {
  create: () => ({ methods: [] }),
};
export const tempo = () => ({});
