// BladeX PvP Practice
// © 2026 BladeX. All Rights Reserved.
// Copying, redistributing, modifying, reusing, or re-creating this code (manually or with AI tools) without written permission is prohibited.
// See LICENSE.md.
import { savePersisted, loadPersisted } from '../../../game/persistence.js' ; const PERSIST_KEY = 'mace_toggles' ; const toggles = { windchargeLevel: 1, enchant: 'breach', windBurst: true, escapeMethod: 'water', axe: true } ; loadPersisted(PERSIST_KEY, (loaded) => { if (loaded && typeof loaded === 'object') { delete loaded.stunSlam ; Object.assign(toggles, loaded) } }) ; export function getMaceToggles() { return { ...toggles } } export function setMaceToggles(partial) { Object.assign(toggles, partial) ; savePersisted(PERSIST_KEY, toggles) }