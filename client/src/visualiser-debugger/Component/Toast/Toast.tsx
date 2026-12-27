import React, { useEffect } from 'react';
import Alert from '@mui/material/Alert';
import useMediaQuery from '@mui/material/useMediaQuery';
import type { AlertProps } from '@mui/material/Alert';
import { motion, AnimatePresence } from 'framer-motion';
import { useToastStateStore } from '../../Store/toastStateStore';

const Toast: React.FC = () => {
  const offset = useMediaQuery('(max-width: 860px)') ? 0 : -50;
  const currentMessage = useToastStateStore((state) => state.currentToastMessage);
  const clearMessage = useToastStateStore((state) => state.clearToastMessage);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (currentMessage) {
      timer = setTimeout(() => {
        clearMessage();
      }, currentMessage.durationMs);
    }

    return () => {
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [currentMessage, clearMessage]);

  const getSeverity = (colorTheme: string): AlertProps['severity'] | undefined => {
    switch (colorTheme) {
      case 'info':
        return 'info';
      case 'warning':
        return 'warning';
      case 'error':
        return 'error';
      default:
        return undefined; // No severity for custom colors
    }
  };

  return (
    <AnimatePresence>
      {currentMessage && (
        <motion.div
          style={{
            position: 'fixed',
            top: 'var(--debugger-toast-top, 20px)',
            right: 'var(--debugger-toast-right, 20px)',
            zIndex: 1000,
            // It covers controls for two seconds, so clicks go to what is underneath.
            pointerEvents: 'none',
          }}
          initial={{ opacity: 0, y: offset }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: offset }}
          transition={{ duration: 0.5 }}
        >
          <Alert
            severity={getSeverity(currentMessage.colorTheme)}
            style={{
              backgroundColor:
                typeof currentMessage.colorTheme === 'string' &&
                !['info', 'warning', 'error'].includes(currentMessage.colorTheme)
                  ? currentMessage.colorTheme
                  : undefined,
            }}
          >
            {currentMessage.content}
          </Alert>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default Toast;
