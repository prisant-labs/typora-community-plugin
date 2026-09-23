import path from 'src/path'
import fs from 'src/io/fs/filesystem'
import { useService } from 'src/common/service'
import { Notice } from 'src/ui/components/notice'
import type { PluginManifest } from 'src/plugin/plugin-manifest'
import type { PluginMarketInfo, PluginReadme } from 'src/plugin/plugin-marketplace'
import { ExpandableSection } from './expandable-section'
import { createLinkButton, renderLinkToggle } from './plugin-row'


/**
 * "View README" link that lazily loads the repository README into `host`.
 *
 * Uses the `plugin-marketplace` service, whose README cache is cleared when
 * the GitHub proxy changes.
 */
export function createReadmeLink(info: PluginMarketInfo, host: HTMLElement) {
  const i18n = useService('i18n')
  const t = i18n.t.settingTabs.pluginMarketplace
  const tc = i18n.t.settingTabs.pluginCommon
  const marketplace = useService('plugin-marketplace')
  const github = useService('github')

  const button = createLinkButton('book', tc.readmeShow)
  button.title = t.readmeViewDesc
  button.dataset.focusKey = 'readme'

  new ExpandableSection({
    iconClass: 'fa-book',
    title: t.readmeViewDesc,
    labelView: tc.readmeShow,
    labelCollapse: tc.readmeHide,
    labelLoading: tc.readmeLoading,
    labelNotFound: t.readmeNotFound,
    fetchContent: () => marketplace.getPluginReadme(info)
      .then(readme => readme && resolveReadmeUrls(info, readme, github)),
    mdRenderer: useService('markdown-renderer'),
  }).attach(button, host, renderLinkToggle)

  return button
}

/**
 * "Open local folder" link for an installed plugin's `manifest.dir`.
 */
export function createOpenFolderLink(manifest: PluginManifest) {
  const tc = useService('i18n').t.settingTabs.pluginCommon

  const button = createLinkButton('folder', tc.openFolder, () => {
    button.disabled = true
    openPluginFolder(manifest.dir)
      .finally(() => button.disabled = false)
  })
  button.title = tc.openFolderTitle
  button.dataset.focusKey = 'folder'

  return button
}

/**
 * Open an installed plugin directory with the system file manager.
 * Shows an error and resolves `false` when the directory is unknown or missing.
 */
export async function openPluginFolder(dir: string | undefined): Promise<boolean> {
  const tc = useService('i18n').t.settingTabs.pluginCommon

  const exists = !!dir && await fs.access(dir).then(() => true, () => false)
  if (!exists) {
    Notice.error(tc.folderMissing)
    return false
  }

  await useService('app').openFileWithDefaultApp(dir!)
  return true
}

/**
 * Rewrite relative image/link references in README markdown to absolute URLs of the repository.
 */
export function resolveReadmeUrls(
  info: PluginMarketInfo,
  readme: PluginReadme,
  github: { rawUrl: string, baseUrl: string },
): string {
  const dir = path.dirname(readme.filepath)
  const rawBase = github.rawUrl + info.repo + '/' + readme.branch + '/'
  const webBase = github.baseUrl + info.repo + '/blob/' + readme.branch + '/'

  const toAbsoluteRef = (ref: string, base: string): string | null => {
    if (!ref || ref.startsWith('#') || isProtocolRef(ref)) return null
    const target = ref.startsWith('/') ? ref.slice(1) : resolveRelativePath(dir, ref)
    return target ? base + target : null
  }

  let md = readme.md
    .replace(/(^|[^!("'=`])!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^)]*["'])?\)/g, (match, prefix, alt, src) => {
      const url = toAbsoluteRef(src.trim(), rawBase)
      return url ? `${prefix}![${alt}](${url})` : match
    })

  md = md.replace(/(^|[^!("'=`])\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^)]*["'])?\)/g, (match, prefix, label, href) => {
    const url = toAbsoluteRef(href.trim(), webBase)
    return url ? `${prefix}[${label}](${url})` : match
  })

  return md
}

/**
 * Returns true when the reference has a protocol (http:, https:, data:, mailto:, //cdn… etc.) and must not be rewritten.
 */
function isProtocolRef(ref: string) {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(ref)
}

/**
 * Resolve a path relative to `baseDir`, normalizing `.` and `..` segments. Returns null if it escapes the root.
 */
function resolveRelativePath(baseDir: string, target: string): string | null {
  const base = (baseDir === '' || baseDir === '.' ? [] : baseDir.split(/[\\\/]+/).filter(Boolean))
    .map(s => s.toLowerCase())

  let segments = [...base]

  for (const seg of target.split('/')) {
    if (!seg || seg === '.') continue
    if (seg === '..') {
      if (!segments.length) return null
      segments.pop()
    } else {
      segments.push(seg)
    }
  }

  return segments.join('/')
}
