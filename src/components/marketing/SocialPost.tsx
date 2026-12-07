import type { SocialPost } from "../../lib/social-posts";
import styles from "./social-posts.module.css";

/** The business and the post's state, above its picture. */
export function PostHead({ post, state }: { post: SocialPost; state: string }) {
  return (
    <div className={styles.head}>
      <strong dir="auto">{post.business}</strong>
      <span>{state}</span>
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
