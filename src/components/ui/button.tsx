
import React from 'react';
import clsx from 'clsx';

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' };

export const Button: React.FC<Props> = ({ variant='primary', className, ...props }) => {
  const classes = clsx('btn', className);
  return <button {...props} className={classes} />;
};

export default Button;
