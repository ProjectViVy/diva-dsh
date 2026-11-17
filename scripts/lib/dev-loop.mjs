import { PROFILE } from './vivy.mjs'

/** Split development-loop options from arguments passed to the selected DSH profile. */
export function createDevPlan(argv) {
  const watcherArgs = ['--no-serve']
  const appArgs = []
  let serve = true
  let profile

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--') continue
    if (arg === '--skip-build' || arg === '--poll' || arg.startsWith('--poll=')) {
      watcherArgs.push(arg)
    } else if (arg === '--no-serve') {
      serve = false
    } else if (arg === '--profile') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error('dev: --profile requires a name')
      if (profile !== undefined) throw new Error('dev: specify --profile only once')
      profile = value
      index += 1
    } else if (arg.startsWith('--profile=')) {
      const value = arg.slice('--profile='.length)
      if (!value) throw new Error('dev: --profile requires a name')
      if (profile !== undefined) throw new Error('dev: specify --profile only once')
      profile = value
    } else {
      appArgs.push(arg)
    }
  }

  if (!serve && (appArgs.length > 0 || profile !== undefined)) {
    throw new Error('dev: --no-serve cannot be combined with DSH profile arguments')
  }

  const serverArgs = serve
    ? ['--profile', profile ?? PROFILE, '--no-open', ...appArgs]
    : []
  return { watcherArgs, serve, serverArgs }
}
