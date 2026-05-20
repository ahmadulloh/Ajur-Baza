/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Company {
  id?: string;
  number: number;
  company: string;
  inn: string;
  directorPhone: string;
  accountantPhone: string;
  telegram: string;
  address: string;
  note: string;
  createdAt?: any;
}

export interface ToastState {
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  visible: boolean;
}
