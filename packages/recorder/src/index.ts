// Ponto de entrada público do pacote.
export { motionAngle, SWING_DEGREES, VIDEO_MOTION_ORDER, VIDEO_MOTIONS } from './motion';
export type { VideoMotion } from './motion';
export {
  DEFAULT_DURATION,
  frameCount,
  frameProgress,
  LIVE_MAX_SECONDS,
  scaledSize,
  VIDEO_DURATIONS,
  VIDEO_FORMAT_ORDER,
  VIDEO_FORMATS,
  VIDEO_FPS,
} from './formats';
export type { VideoFormat, VideoFormatInfo } from './formats';
export { chooseVideoEncoding, pickEncoding, recordVideo, startLiveRecording } from './encode';
export type {
  CanEncode,
  LiveRecording,
  LiveRecordOptions,
  RecordedVideo,
  RecordOptions,
  VideoCodecChoice,
  VideoContainer,
  VideoEncoding,
} from './encode';
