import { DenseSelect } from '../ui/Field';

interface SortSelectProps {
    value: string;
    onChange: (value: string) => void;
    /** [sort key sent to the API, visible label]; "-" in front of a key means descending. */
    options: ReadonlyArray<readonly [string, string]>;
}

/** The sort control of the admin lists that are cards rather than tables. */
const SortSelect = ({ value, onChange, options }: SortSelectProps) => (
    <DenseSelect aria-label="Sắp xếp" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, label]) => (
            <option key={key} value={key}>
                {label}
            </option>
        ))}
    </DenseSelect>
);

export default SortSelect;
