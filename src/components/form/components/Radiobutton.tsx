/**
 * @fileoverview
 * Form component
 *
 * @module components/form/components/Switch
 * @author Braulio Rodriguez <brauliorg@gmail.com>
 * @version 0.3.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import InputLabel from '@mui/material/InputLabel';
import FormControlLabel from '@mui/material/FormControlLabel';
import type {
  RadioItem,
  RadiobuttonProps,
} from '../../../types/components/form.types';

const Radiobutton: React.FC<RadiobuttonProps> = ({ block }) => {
  const [selected, setSelected] = useState<string>(block.items[0].item); // Set the first value as default

  useEffect(() => {
    const current = block.value || block.items[0]?.item || '';
    setSelected(current);
    // Hide or show components according to the current value
    if (block.referred) {
      Object.keys(block.items).forEach((key) => {
        const itemId = block.items[parseInt(key)].item;
        const elements = document.querySelectorAll(`.${itemId}`);
        elements.forEach((element) => {
          (element as HTMLElement).style.display =
            current === itemId ? 'none' : 'block';
        });
      });
    }
  }, [block.value, block.items, block.referred]);

  const handleChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>): void => {
      const value = event.target.value;
      setSelected(value);
      // Keep the form state in sync. The visible RadioGroup uses an internal
      // name (mail_setting_0011_none), so forward the field name explicitly;
      // otherwise the form would never update `mail_setting`.
      block.onChange?.({
        target: { name: block.name, id: block.id, value },
      } as unknown as React.ChangeEvent<HTMLInputElement>);
      // Hide or show components according to selected value
      if (block.referred) {
        Object.keys(block.items).forEach((key) => {
          const itemId = block.items[parseInt(key)].item;
          const elements = document.querySelectorAll(`.${itemId}`);
          elements.forEach((element) => {
            (element as HTMLElement).style.display =
              value === itemId ? 'none' : 'block';
          });
        });
      }
    },
    [block.items, block.referred, block.onChange],
  );

  return (
    <>
      <br />
      <div
        className={`custom-checkbox custom-control custom-control-inline ${block.ref ?? ''}`}
      >
        <InputLabel id={`${block.id}-label`}>{block.label}</InputLabel>
        <input
          type="hidden"
          id={block.id}
          name={block.name}
          value={selected || ''}
          readOnly
        />
        <RadioGroup
          name={`${block.name}_0011_none`}
          id={`${block.id}_0011_none`}
          aria-label={`${block.name}_0011_none`}
          value={selected || ''}
          onChange={handleChange}
          row
        >
          {block.items.map((option: RadioItem) => (
            <FormControlLabel
              key={option.item}
              value={option.item}
              control={<Radio />}
              label={option.textitem}
            />
          ))}
        </RadioGroup>
      </div>
      <br />
    </>
  );
};

export default Radiobutton;
