const require_main = require("../main.cjs");
// lib/server/gamePost.ts
/**
* The permanent game post. Exactly one per installation: the post id is stored in Redis and a
* counter acts as a lock, so a double-clicked menu item or a re-fired install trigger can't
* create duplicates.
*/
var TABLE = "meta";
var ID = "gamePost";
var LOCK_KEY = "key:gamepost:lock";
var GAME_POST_TITLE = "🏙️ Build Our City — Play Together";
async function getGamePost(r = require_main.getRedis()) {
	return require_main.docGet(TABLE, ID, r);
}
/** Creates (and pins) the game post if none exists. Safe to call repeatedly and concurrently. */
async function ensureGamePost(r = require_main.getRedis()) {
	const existing = await getGamePost(r);
	if (existing) return {
		created: false,
		postId: existing.postId
	};
	const subredditName = require_main.context.subredditName;
	if (!subredditName) return {
		created: false,
		postId: null,
		reason: "no_subreddit"
	};
	if (await r.incrBy(LOCK_KEY, 1) !== 1) return {
		created: false,
		postId: null,
		reason: "in_progress"
	};
	try {
		const post = await require_main.reddit.submitCustomPost({
			subredditName,
			title: GAME_POST_TITLE,
			entry: "default",
			textFallback: { text: "Every member helps build one shared city. Open this post in the Reddit app or on new Reddit to play." }
		});
		await require_main.docSet(TABLE, ID, {
			postId: post.id,
			createdAt: Date.now()
		}, r);
		try {
			await post.sticky();
		} catch (e) {
			console.warn("Could not pin the game post (needs moderator permission):", e);
		}
		return {
			created: true,
			postId: post.id
		};
	} catch (e) {
		await r.del(LOCK_KEY);
		throw e;
	}
}
exports.ensureGamePost = ensureGamePost;
