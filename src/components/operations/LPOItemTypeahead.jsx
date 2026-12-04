// frontend/src/components/operations/LPOItemTypeahead.jsx
import React, { useState, useRef, useEffect } from 'react';

export default function LPOItemTypeahead({
  value,
  onChange,
  onSelect,
  inventory,
  baseInputClasses,
  parentOnKeyDown,
  containerClassName = 'w-full lg:w-[30%]',
  placeholder = 'e.g., SPECIAL PARATHA',
  inputProps = {}
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef(null);
  const listRef = useRef(null);

  const cleanSearch = String(value ?? '').trim().toLowerCase();
  const safeInventory = Array.isArray(inventory) ? inventory : [];
  const filteredInventory = safeInventory.filter(
    (p) => p && String(p.product_name || '').toLowerCase().includes(cleanSearch)
  );

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen && activeIndex >= 0 && listRef.current) {
      const activeElement = listRef.current.children[activeIndex];
      if (activeElement && typeof activeElement.scrollIntoView === 'function') {
        activeElement.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [activeIndex, isOpen]);

  const handleItemSelect = (product) => {
    if (typeof onSelect === 'function') {
      onSelect(product);
    }
    setIsOpen(false);
    setActiveIndex(-1);

    // Auto-advance focus to the KG/QTY field in the same row
    setTimeout(() => {
      try {
        if (containerRef.current) {
          const parentRow = containerRef.current.closest('.flex');
          if (parentRow) {
            const qtyInput =
              parentRow.querySelector('input[data-order-qty="true"]') ||
              parentRow.querySelector('input[type="number"]');
            if (qtyInput) {
              qtyInput.focus();
              if (typeof qtyInput.select === 'function') {
                qtyInput.select();
              }
            }
          }
        }
      } catch (err) {
        console.warn('[LPOItemTypeahead] Focus handoff warning:', err.message);
      }
    }, 40);
  };

  const handleKeyDown = (e) => {
    if (!e || !e.key) return;

    if (isOpen && filteredInventory.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev < filteredInventory.length - 1 ? prev + 1 : prev));
        return;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev > 0 ? prev - 1 : 0));
        return;
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        if (activeIndex >= 0 && filteredInventory[activeIndex]) {
          e.preventDefault();
          handleItemSelect(filteredInventory[activeIndex]);
          return;
        }
        // Close dropdown cleanly when advancing to Qty via Enter without highlighting an item
        if (e.key === 'Enter') {
          setIsOpen(false);
        }
      } else if (e.key === 'Escape') {
        setIsOpen(false);
        setActiveIndex(-1);
        return;
      }
    }

    if (typeof parentOnKeyDown === 'function') {
      parentOnKeyDown(e);
    }
  };

  return (
    <div
      className={`${containerClassName} relative product-search-container ${isOpen ? 'z-[100]' : 'z-10'}`}
      ref={containerRef}
    >
      <input
        type="text"
        placeholder={placeholder}
        value={String(value ?? '')}
        onChange={(e) => {
          setActiveIndex(-1);
          if (typeof onChange === 'function') onChange(e.target.value);
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        className={`${baseInputClasses} uppercase`}
        {...inputProps}
      />

      {isOpen && safeInventory.length > 0 && (
        <div
          ref={listRef}
          className="absolute top-[calc(100%+4px)] left-0 w-full max-h-64 overflow-y-auto bg-white rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.2)] border border-slate-100 z-[120]"
        >
          {filteredInventory.map((product, index) => (
            <div
              key={product.inv_id || `inv-${index}`}
              onClick={() => handleItemSelect(product)}
              className={`p-4 cursor-pointer border-b border-slate-50 last:border-0 transition-colors group flex justify-between items-center gap-4 ${
                activeIndex === index
                  ? 'bg-brand-light/10 border-l-4 border-l-brand-dark'
                  : 'hover:bg-brand-light/5 border-l-4 border-transparent'
              }`}
            >
              <div className="flex flex-col flex-1 min-w-0">
                <span
                  className={`text-sm font-bold uppercase truncate transition-colors ${
                    activeIndex === index ? 'text-brand-dark' : 'text-slate-800 group-hover:text-brand-dark'
                  }`}
                >
                  {product.product_name}
                </span>
                <span className="text-[10px] font-semibold text-slate-400 mt-1">
                  {product.weight} • {product.qty} IN STOCK
                </span>
              </div>

              {product.price > 0 && (
                <span className="shrink-0 text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1.5 rounded-md border border-emerald-100/50">
                  AED {product.price}
                </span>
              )}
            </div>
          ))}
          {filteredInventory.length === 0 && (
            <div className="px-4 py-6 text-sm font-medium text-slate-500 text-center italic bg-slate-50/50">
              No matching items. Type custom description.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
