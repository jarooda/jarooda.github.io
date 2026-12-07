import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Loader, LoaderContext } from 'astro/loaders';
import { load as yamlLoad } from 'js-yaml';
import type { MarkdownRenderer } from '@astrojs/markdown-remark';

interface GitHubLoaderOptions {
  owner: string;
  repo: string;
  path: string;
  branch?: string;
}

interface GitHubContent {
  name: string;
  path: string;
  type: 'file' | 'dir';
  download_url?: string;
}

interface MarkdownFile {
  path: string;
  content: string;
}

// Parse frontmatter from markdown content
function parseFrontmatter(content: string, filename?: string): { data: Record<string, any>; body: string } {
  const frontmatterRegex = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);
  
  if (!match) {
    return { data: {}, body: content };
  }

  const frontmatterText = match[1];
  const body = match[2];
  
  try {
    // Parse YAML frontmatter
    const data = yamlLoad(frontmatterText) as Record<string, any>;
    
    // Transform date strings to Date objects
    if (data && typeof data === 'object') {
      if (data.pubDate && typeof data.pubDate === 'string') {
        data.pubDate = new Date(data.pubDate);
      }
      if (data.updatedDate && typeof data.updatedDate === 'string') {
        data.updatedDate = new Date(data.updatedDate);
      }
    }
    
    return { data: data || {}, body };
  } catch (error) {
    const fileContext = filename ? ` in file: ${filename}` : '';
    console.error(`Failed to parse frontmatter${fileContext}:`, error);
    return { data: {}, body: content };
  }
}

export function githubLoader(options: GitHubLoaderOptions): Loader {
  let markdownProcessor: MarkdownRenderer | null = null;

  return {
    name: 'github-loader',
    load: async (context: LoaderContext) => {
      const { owner, repo, path, branch = 'main' } = options;
      const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${path}?ref=${branch}`;

      // Initialize markdown processor from the configured `markdown.processor`
      // so the remark/rehype plugins in astro.config.ts are applied.
      if (!markdownProcessor) {
        const { markdown } = context.config;
        markdownProcessor = await markdown.processor.createRenderer({
          image: markdown.image,
          syntaxHighlight: markdown.syntaxHighlight,
          shikiConfig: markdown.shikiConfig,
          gfm: markdown.gfm,
          smartypants: markdown.smartypants
        });
      }

      // Astro only passes a watcher in dev. Builds stay strict so a failed
      // request can't deploy a site without its content.
      const isDev = Boolean(context.watcher);
      const cacheFile = new URL(`.astro/github-cache/${owner}-${repo}-${branch}.json`, context.config.root);

      try {
        const files = await fetchMarkdownFiles(apiUrl, isDev);
        await storeFiles(files, context, path, markdownProcessor);
        if (isDev) await writeCache(cacheFile, files, context);

        context.logger.info(`Loaded content from GitHub: ${owner}/${repo}/${path}`);
      } catch (error) {
        const message = `Failed to load content from GitHub ${owner}/${repo}/${path}: ${error}`;
        if (!isDev) {
          context.logger.error(message);
          throw error;
        }

        // Dev fallback (e.g. 403 rate limit): loaded entries, then the last
        // successful download, then an empty collection.
        context.logger.warn(message);
        if (context.store.keys().length > 0) {
          context.logger.warn('Using previously loaded content');
          return;
        }

        const cached = await readCache(cacheFile);
        if (cached) {
          await storeFiles(cached, context, path, markdownProcessor);
          context.logger.warn('Using content cached from the last successful load');
        } else {
          context.logger.warn('No cached content available, the collection will be empty');
        }
      }
    },
  };
}

// Recursively download the .md and .mdx files of a directory. With `strict`, any
// failed request throws; otherwise failed files and subdirectories are skipped.
async function fetchMarkdownFiles(apiUrl: string, strict: boolean): Promise<MarkdownFile[]> {
  const response = await fetch(apiUrl, {
    headers: {
      'Accept': 'application/vnd.github.v3+json',
      'User-Agent': 'Astro-Loader',
    },
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned ${response.status}: ${response.statusText} for ${apiUrl}`);
  }

  const items: GitHubContent[] = await response.json();
  const files: MarkdownFile[] = [];

  for (const item of items) {
    if (item.type === 'dir') {
      const subUrl = new URL(apiUrl);
      subUrl.pathname += `/${item.name}`;
      try {
        files.push(...(await fetchMarkdownFiles(subUrl.href, strict)));
      } catch (error) {
        if (strict) throw error;
      }
    } else if (/\.(md|mdx)$/.test(item.name) && !item.name.startsWith('_') && item.download_url) {
      const contentResponse = await fetch(item.download_url);
      if (contentResponse.ok) {
        files.push({ path: item.path, content: await contentResponse.text() });
      } else if (strict) {
        throw new Error(`GitHub returned ${contentResponse.status} for ${item.path}`);
      }
    }
  }

  return files;
}

async function storeFiles(
  files: MarkdownFile[],
  context: LoaderContext,
  basePath: string,
  markdownProcessor: MarkdownRenderer
): Promise<void> {
  // Rebuild from scratch each load so entries deleted from the repo are
  // removed. The store is persisted across builds, so without clearing it
  // `store.set` would only ever add/update — stale (deleted) files would
  // keep rendering. We clear only after the download succeeds so a failed
  // request doesn't wipe previously loaded content.
  context.store.clear();

  for (const file of files) {
    const { data: frontmatter, body } = parseFrontmatter(file.content, file.path);

    // Create an ID from the file path
    const id = file.path.replace(`${basePath}/`, '').replace(/\.(md|mdx)$/, '');

    // Process only the markdown body (without frontmatter) to get rendered HTML and metadata
    const { code: html, metadata } = await markdownProcessor.render(body);

    // Extract remarkPluginFrontmatter from metadata
    const remarkPluginFrontmatter = metadata.frontmatter || {};

    // Store the entry with parsed frontmatter, body, and rendered content
    context.store.set({
      id,
      data: frontmatter,
      body,
      rendered: {
        html,
        metadata: {
          ...metadata,
          remarkPluginFrontmatter,
        },
      },
    });
  }
}

async function writeCache(file: URL, files: MarkdownFile[], context: LoaderContext): Promise<void> {
  try {
    await mkdir(new URL('.', file), { recursive: true });
    await writeFile(file, JSON.stringify(files));
  } catch (error) {
    context.logger.warn(`Could not cache GitHub content: ${error}`);
  }
}

async function readCache(file: URL): Promise<MarkdownFile[] | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}
