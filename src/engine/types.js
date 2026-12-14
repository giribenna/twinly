// File-type groups shared by the scanner and the folder counter.
const TYPES = {
  photos: ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'heic', 'heif', 'avif'],
  raw: ['cr2', 'cr3', 'nef', 'arw', 'dng', 'orf', 'rw2', 'raf', 'srw', 'pef'],
  videos: ['mp4', 'mov', 'avi', 'mkv', 'wmv', 'm4v', '3gp', 'webm', 'mts', 'mpg', 'mpeg'],
  documents: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'odt', 'ods', 'odp', 'csv', 'md', 'pages', 'key', 'numbers'],
  music: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'wma', 'opus', 'aiff']
};
module.exports = { TYPES };
