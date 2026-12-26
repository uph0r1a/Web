/** Where the work is done (FEAT-08). The keys are `WorkModes.All` on the server. */
export const WORK_MODES = [
    { key: 'onsite', label: 'Tại văn phòng' },
    { key: 'remote', label: 'Từ xa' },
    { key: 'hybrid', label: 'Kết hợp' },
] as const;

export const workModeLabel = (key: string | null | undefined): string => WORK_MODES.find((mode) => mode.key === key)?.label ?? '';
