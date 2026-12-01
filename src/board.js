export const W = 720, H = 1600, R = 77;
export const rad = degrees => degrees * Math.PI / 180;
export const degrees = radians => radians * 180 / Math.PI;
export const wrap = a => ((a + 180) % 360 + 360) % 360 - 180;
export const jet = (angle, radius) => [Math.cos(rad(angle)) * radius, Math.sin(rad(angle)) * radius];
