const FILE_SIZE_MAX = 2 * 1024 * 1024 * 1024; // 2GB
const FILE_SIZE_WARNING = 500 * 1024 * 1024; // 500MB

/**
 * 動画のサイズを確認し、扱えるなら true。大きすぎれば知らせ、大きい場合は続けるか尋ねる。
 * パネルを切り替える前に呼び、断られたときに今の作業を消さないようにする
 */
export function acceptVideoSize(file: File): boolean {
	if (file.size > FILE_SIZE_MAX) {
		alert(
			`ファイルサイズが大きすぎます（${(file.size / 1024 / 1024 / 1024).toFixed(2)}GB）。${FILE_SIZE_MAX / 1024 / 1024 / 1024}GB以下のファイルを選択してください。`
		);
		return false;
	}
	if (file.size >= FILE_SIZE_WARNING) {
		const sizeMB = (file.size / 1024 / 1024).toFixed(0);
		return confirm(
			`ファイルサイズが大きいため（${sizeMB}MB）、圧縮に時間がかかる場合があります。続行しますか？`
		);
	}
	return true;
}
