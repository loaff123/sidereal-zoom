export const zenith = {
  width: 6720,
  height: 4480,
  pitch: 5.36,
  focal: 12,
  min: 11,
  max: 35,
  dec: -37.8,
  angle: 0,
  time: 4,
  blur: 2,
  crop: [0, 0, 1, 1],
}
export const examples = [
  zenith,
  { ...zenith, angle: 35, dec: 0, time: 4, crop: [0.16, 0.08, 0.84, 0.92], focal: 20 },
  { ...zenith, dec: 90, angle: 0, focal: 24, time: 6 },
  {
    ...zenith,
    dec: -9,
    angle: -80,
    min: 5,
    focal: 5.3,
    max: 15,
    time: 13.8,
    crop: [0.67, 0.64, 0.94, 0.74],
  },
]
