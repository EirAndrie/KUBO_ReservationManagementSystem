import { Dropdown } from 'antd';
import { CloseOutlined, PlusOutlined } from '@ant-design/icons';
import styles from './common.module.css';

export interface FilterChipProps<V extends string> {
  /** Field name, e.g. "Status". */
  name: string;
  value?: V;
  options: Array<{ value: V; label: string }>;
  onChange: (value: V | undefined) => void;
}

/**
 * Add-on filter: shows `+ Status` until a value is chosen, then `Status: X ×`.
 * Opening it lists the options; the × clears the filter.
 */
export function FilterChip<V extends string>({ name, value, options, onChange }: FilterChipProps<V>) {
  const current = options.find((o) => o.value === value);
  const menu = {
    selectable: true,
    selectedKeys: value ? [value] : [],
    items: options.map((o) => ({ key: o.value, label: o.label })),
    onClick: ({ key }: { key: string }) => onChange(key as V),
  };

  if (!current) {
    return (
      <Dropdown trigger={['click']} menu={menu}>
        <button type="button" className={styles.chip}>
          <PlusOutlined style={{ fontSize: 10 }} /> {name}
        </button>
      </Dropdown>
    );
  }

  // Two sibling buttons in one chip: a button inside a button is invalid HTML
  // and keyboard users could not reach the inner one reliably.
  return (
    <span className={`${styles.chip} ${styles.chipActive}`}>
      <Dropdown trigger={['click']} menu={menu}>
        <button type="button" className={styles.chipTrigger}>
          {name}: {current.label}
        </button>
      </Dropdown>
      <button
        type="button"
        aria-label={`Clear ${name} filter`}
        className={styles.chipClear}
        onClick={() => onChange(undefined)}
      >
        <CloseOutlined />
      </button>
    </span>
  );
}
