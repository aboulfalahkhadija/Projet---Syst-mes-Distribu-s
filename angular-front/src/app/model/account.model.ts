export interface Customer {
  id?: number;
  name?: string;
  email?: string;
}

export interface AccountOperation {
  id?: number;
  operationDate?: string;
  amount?: number;
  type?: string;
  description?: string;
  accountId?: string;
}

export interface Account {
  id?: string;
  balance?: number;
  createdAt?: string;
  type?: string;
  customerId?: number;
  customer?: Customer;
}

export enum RequestStatus {
  SUCCESS = 0,
  ERROR = 1,
}

export interface AccountListState {
  accounts?: Account[];
  status?: RequestStatus;
  errorMessage?: string;
}
