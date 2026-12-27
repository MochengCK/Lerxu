// Lerxu User-Agent presets (HTTP only; the download engine manages its own
// BT peer ID / tracker User-Agent).
export const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// Other optional UA values.
export const TRANSMISSION_UA = 'Transmission/3.00'
export const DU_UA = 'netdisk;6.0.0.12;PC;PC-Windows;10.0.16299;WindowsBaiduYunGuanJia'

export default {
  transmission: TRANSMISSION_UA,
  chrome: CHROME_UA,
  du: DU_UA
}
