import { useState } from 'react';
import { Modal } from '../Modal/Modal';
import { AlertTriangle } from 'lucide-react';

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  requireText = null,
}) {
  const [inputValue, setInputValue] = useState('');
  const isConfirmDisabled = requireText ? inputValue !== requireText : false;

  const handleConfirm = () => {
    if (isConfirmDisabled) return;
    onConfirm();
    onClose();
    setInputValue('');
  };

  const handleClose = () => {
    setInputValue('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title={title} size="sm" variant={variant}>
      <div className="confirm-dialog" style={{ textAlign: 'center' }}>
        {variant === 'danger' && (
          <div
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '48px',
              height: '48px',
              borderRadius: '9999px',
              background: 'var(--error-background)',
              color: 'var(--destructive)',
              marginBottom: '14px',
            }}
          >
            <AlertTriangle size={22} />
          </div>
        )}
        <p style={{ color: 'var(--text-secondary)', marginBottom: '20px', lineHeight: 1.55, fontSize: '0.9375rem' }}>
          {description}
        </p>

        {requireText && (
          <div style={{ marginBottom: '20px', textAlign: 'left' }}>
            <label style={{ display: 'block', fontSize: '0.85rem', marginBottom: '6px', color: 'var(--text-secondary)' }}>
              Type <strong style={{ color: 'var(--foreground)' }}>{requireText}</strong> to confirm
            </label>
            <input
              type="text"
              className="input"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              autoFocus
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
          <button type="button" className="btn btn-secondary" onClick={handleClose}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn btn-${variant === 'danger' ? 'danger' : 'primary'}`}
            onClick={handleConfirm}
            disabled={isConfirmDisabled}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
