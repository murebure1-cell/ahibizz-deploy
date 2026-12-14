import type { SocialPost } from "../../lib/social-posts";
import styles from "./social-posts.module.css";

/** The first letters of the business's name, for its round mark in the post's head. */
function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

/**
 * The business and the post's state, above its picture (prototype "objava-glava"): a round mark
 * with the business's initials, its name and the state as a pill.
 */
export function PostHead({
  post,
  state,
  tone,
}: {
  post: SocialPost;
  state: string;
  /** The pill's colour: waiting for the owner, done, or refused. */
  tone?: "wait" | "ok" | "error";
}) {
  return (
    <div className={styles.head}>
      <span className={styles.who}>
        <span className={styles.mark} aria-hidden="true">
          {initials(post.business)}
        </span>
        <strong dir="auto">{post.business}</strong>
      </span>
      <span className="ui-status" data-tone={tone}>
        {state}
      </span>
    </div>
  );
}

/** The business's own picture, or a line saying it has none. */
export function PostPicture({ post, empty }: { post: SocialPost; empty: string }) {
  return post.image ? (
    // biome-ignore lint/performance/noImgElement: the business's own picture, already sized and cached.
    <img src={post.image} alt="" className={styles.picture} loading="lazy" />
  ) : (
    <div className={styles.noPicture}>{empty}</div>
  );
}
