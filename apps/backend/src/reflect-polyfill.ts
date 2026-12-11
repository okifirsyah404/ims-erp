/**
 * Loads the `Reflect.getMetadata` polyfill tsyringe needs (this project has
 * `emitDecoratorMetadata: true`; tsyringe's CJS entry throws at load without
 * it, on Bun too).
 *
 * @remarks
 * Its own ES module on purpose, imported first by `src/index.ts`. `bun build`
 * emits imported ES module bodies in import order but evaluates the entry
 * file's own CommonJS imports after all of them, so `import 'reflect-metadata'`
 * written directly in the entry runs too late in the compiled image (it only
 * worked while the bundle happened to defer the modules that load tsyringe).
 */
import 'reflect-metadata';
