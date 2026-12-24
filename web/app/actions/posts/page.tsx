import { gql } from 'graphql-tag';
import { css, type Handle } from 'remix/component';

import { englishIn } from '#/lib/locales.ts';
import type { PostQuery, PostsQuery } from '#/types/graphql.ts';
import { getApp } from '#/ui/app-context.tsx';
import { Link } from '#/ui/link.tsx';
import { PageHeader } from '#/ui/page-header.tsx';
import { PostArtwork, postArtworkFragment, postsHeroTarget } from '#/ui/post-artwork.tsx';
import { PostContent, postContentFragment } from '#/ui/post-content.tsx';
import { card, cardGrid, cardSummary, cardTitle, merge, text } from '#/ui/public/styles.ts';

export const postsQuery = gql`
  query Posts($after: String, $first: Int) {
    posts(after: $after, first: $first, status: PUBLISH) {
      edges {
        cursor
        node {
          ...PostArtwork_post
          id
          slug
          summary
          title
        }
      }
      pageInfo {
        hasNextPage
      }
    }
  }
  ${postArtworkFragment}
`;

export function PostsPage(
  handle: Handle<{
    posts: NonNullable<PostsQuery['posts']>;
    artworkSeed: string;
  }>
) {
  const { t, locale, pages } = getApp(handle);
  const english = englishIn(locale);

  return () => {
    const { posts, artworkSeed } = handle.props;
    const { postIndices: heroPosts } = postsHeroTarget(posts.edges, artworkSeed);
    return (
      <article>
        <PageHeader
          display
          eyebrow={t('posts.count', { count: posts.edges.length })}
          title={t('posts.heading')}
        />
        <div mix={css(cardGrid)}>
          {posts.edges.map(({ node }, index) => (
            <Link
              href={pages.post.href({ slug: node.slug })}
              mix={css(merge(card, { overflow: 'hidden', borderRadius: '0.75rem' }))}
            >
              <div
                mix={css({
                  aspectRatio: '3 / 2',
                  overflow: 'hidden',
                  backgroundColor: 'var(--neutral-950)',
                })}
              >
                <PostArtwork
                  post={node}
                  seed={`${artworkSeed}:${node.id}`}
                  variant="collage"
                  priority={heroPosts.has(index)}
                  lazy={index >= 2}
                />
              </div>
              <div lang={english} mix={css({ padding: '1rem' })}>
                <h2 mix={css({ ...cardTitle, ...text.base })}>{node.title}</h2>
                {node.summary && <p mix={css(cardSummary(2))}>{node.summary}</p>}
              </div>
            </Link>
          ))}
        </div>
      </article>
    );
  };
}

export const postQuery = gql`
  query Post($slug: String) {
    post(slug: $slug) {
      id
      date
      slug
      summary
      title
      updatedAt
      editorState {
        ...PostContent_editorState
      }
      featuredMedia {
        id
        destination
        ... on ImageUpload {
          altText
          fileName
          height
          width
          crops {
            fileName
            height
            width
          }
        }
      }
    }
  }
  ${postContentFragment}
`;

export function PostPage(handle: Handle<{ post: NonNullable<PostQuery['post']> }>) {
  const { t, locale, pages } = getApp(handle);
  const english = englishIn(locale);

  return () => {
    const { post } = handle.props;
    return (
      <article mix={css({ width: '40rem', maxWidth: '100%' })}>
        <PageHeader
          eyebrow={t('posts.heading')}
          back={pages.posts.href()}
          title={english ? <span lang={english}>{post.title}</span> : post.title}
        />
        <PostContent
          listenLabel={t('artists.listen')}
          playLabel={(title) => t('videos.play', { title })}
          locale={locale}
          editorState={post.editorState}
        />
      </article>
    );
  };
}
