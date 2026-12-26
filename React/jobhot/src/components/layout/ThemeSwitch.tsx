import { useId } from 'react';
import { setTheme, useTheme, type ThemeChoice } from '../../lib/theme';

const CHOICES: Array<{ value: ThemeChoice; label: string }> = [
    { value: 'system', label: 'Hệ thống' },
    { value: 'light', label: 'Sáng' },
    { value: 'dark', label: 'Tối' },
];

// No icons and no shared helpers on purpose: the footer loads this lazily, and anything it borrowed from the first chunk would count against its budget.
/** Three radio buttons drawn as one control. Colours come from the text around it, so it sits on the footer band and on a dashboard alike. */
const ThemeSwitch = ({ className = 'mx-auto mb-4 w-full max-w-[1104px]' }: { className?: string }) => {
    const choice = useTheme();
    const name = useId();

    return (
        <fieldset className={`m-0 flex items-center border-0 p-0 ${className}`}>
            <legend className="sr-only">Giao diện</legend>
            {CHOICES.map(({ value, label }) => (
                <label key={value} className="relative rounded-pill has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-current">
                    <input type="radio" name={name} value={value} checked={choice === value} onChange={() => setTheme(value)} className="peer sr-only focus-visible:outline-none" />
                    <span className="flex min-h-11 cursor-pointer items-center rounded-pill border border-transparent px-3 text-sm font-semibold peer-checked:border-current">{label}</span>
                </label>
            ))}
        </fieldset>
    );
};

export default ThemeSwitch;
