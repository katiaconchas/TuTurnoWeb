// types.ts

// Tipos de Rol
export type Role = "trabajador" | "supervisor" | "rrhh";
export type UserStatus = 'activo' | 'suspendido';
// Estructura de 'data' para crear un usuario
export interface CreateUserData {
  email: string;
  displayName: string;
  role: Role;
  telefono?: string;
  dni?: string;
  sucursales?: string[];
  estado?: string;
}

// Estructura de 'data' para cambiar el rol de un usuario
export interface SetRoleData {
  uid: string;
  newRole: Role;
}
