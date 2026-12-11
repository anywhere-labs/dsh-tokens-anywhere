import { readFileSync } from 'node:fs'
import { satisfies } from 'semver'
import { expect, it } from 'vitest'

interface Manifest {
  private?: boolean
  icon?: string
  main?: string
  exports?: Record<string, unknown>
  files?: string[]
  scripts?: Record<string, string>
  dsh?: { bundle?: { patch?: string }; client?: { platform?: string } }
  engines: Record<string, string>
  peerDependencies: Record<string, string>
  devDependencies: Record<string, string>
}

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as Manifest
const dshPackages = (dependencies: Record<string, string>) => Object.entries(dependencies)
  .filter(([name]) => name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))

/** Whether DSH `version` is in `range` as DSH reads ranges: an empty one admits nothing, and prereleases take part. */
const holds = (version: string, range: string | undefined) =>
  range !== undefined && range.trim() !== '' && satisfies(version, range, { includePrerelease: true })

it('declares the DSH releases it supports in engines.dsh, which DSH reads alone', () => {
  const releases = ['0.2.2-rc.2', '0.2.2-rc.3', '0.2.2', '0.2.3-alpha.1', '0.2.9', '0.3.0-alpha.1', '0.3.0', '0.4.0-alpha.1', '0.4.0']
  expect(releases.filter(version => holds(version, manifest.engines.dsh))).toEqual(['0.2.2-rc.3', '0.2.2', '0.2.3-alpha.1', '0.2.9', '0.3.0-alpha.1', '0.3.0'])
})

it('declares the same range in its DSH peers, for package managers and DSH releases that predate engines.dsh', () => {
  const ranges = dshPackages(manifest.peerDependencies).map(([, range]) => range)
  expect(ranges).not.toEqual([])
  expect(new Set(ranges)).toEqual(new Set([manifest.engines.dsh]))
})

it('supports the DSH release it is built against', () => {
  const built = [...new Set(dshPackages(manifest.devDependencies).map(([, version]) => version))]
  expect(built).toHaveLength(1)
  expect(built.filter(version => holds(version, manifest.engines.dsh))).toEqual(built)
})

it('keeps React out of peerDependencies, matching official DSH client plugins', () => {
  expect(manifest.peerDependencies.react).toBeUndefined()
  expect(manifest.peerDependencies['react-dom']).toBeUndefined()
  expect(manifest.devDependencies.react).toBeDefined()
})

it('satisfies upstream standalone DSH bundle manifest and git-install packaging conventions', () => {
  expect(manifest.private).toBeUndefined()
  expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
  expect(manifest.dsh?.client?.platform).toBe('web')
  expect(manifest.main).toBe('./lib/index.js')
  expect(manifest.icon).toBe('./assets/icon.svg')
  expect(manifest.scripts?.prepare).toContain('tsdown')
  expect(manifest.exports).toMatchObject({
    '.': './lib/index.js',
    './client': './lib/client.js',
    './cordis.patch.yml': './cordis.patch.yml',
    './icon': './assets/icon.svg',
    './locale/*.json': './locale/*.json',
    './package.json': './package.json',
  })
  expect(manifest.files).toEqual(expect.arrayContaining([
    'assets/**',
    'cordis.patch.yml',
    'docs/**',
    'lib/**',
    'locale/**',
    'LICENSE',
    'README.md',
    'README.zh.md',
  ]))
})
