/** FFmpeg のログから長さと処理済みの位置を読む */
function seconds(h: string, m: string, s: string): number {
	return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/** 入力の情報のログ（"Duration: 00:03:21.12"）から長さ（秒）を読む */
export function parseDuration(message: string): number | null {
	const m = message.match(/Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
	return m ? seconds(m[1], m[2], m[3]) : null;
}

/** 変換中のログ（"time=00:01:02.50"）から処理済みの位置（秒）を読む */
export function parseTime(message: string): number | null {
	const m = message.match(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
	return m ? seconds(m[1], m[2], m[3]) : null;
}
