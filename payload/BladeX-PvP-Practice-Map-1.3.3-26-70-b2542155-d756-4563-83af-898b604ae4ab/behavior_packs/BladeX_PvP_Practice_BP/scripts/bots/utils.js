// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
export const PLAYER_EYE_HEIGHT = 1.62001002;

export function getLookAtLocation(baseLocation, targetRotation) {
    const extraDistance = 1000;

    const pitch = targetRotation.x;
    const yaw = targetRotation.y + 90;

    const xz = Math.cos((pitch * Math.PI) / 180);

    const x = xz * Math.cos((yaw * Math.PI) / 180) * extraDistance;
    const y = Math.sin((-pitch * Math.PI) / 180) * extraDistance;
    const z = xz * Math.sin((yaw * Math.PI) / 180) * extraDistance;

    return {
        x: baseLocation.x + x,
        y: baseLocation.y + y + PLAYER_EYE_HEIGHT,
        z: baseLocation.z + z,
    };
}

export function getLookAtRotation(baseLocation, targetLocation) {
    const dx = targetLocation.x - baseLocation.x;
    const dy = targetLocation.y - baseLocation.y - PLAYER_EYE_HEIGHT;
    const dz = targetLocation.z - baseLocation.z;

    const yaw = Math.atan2(dz, dx) * 180 / Math.PI - 90;
    const horizontal = Math.sqrt(dx * dx + dz * dz);
    const pitch = -Math.atan2(dy, horizontal) * 180 / Math.PI;

    return {
        x: pitch,
        y: yaw,
    };
}