-- Tablas de Better Auth propio, esquema `identidad` (001/research.md D-18; 004 D-51).
-- No van en migrations/: en Amplify el servicio de identidad es de la plataforma.
-- La IP y el navegador viven solo en `session` y se borran con la fila al cerrar o vencer.

create schema if not exists identidad;

create table if not exists identidad."user" (
  id                 text primary key,
  name               text not null,
  email              text not null unique,
  "emailVerified"    boolean not null,
  image              text,
  "createdAt"        timestamptz not null,
  "updatedAt"        timestamptz not null,
  "twoFactorEnabled" boolean,
  role               text,
  banned             boolean,
  "banReason"        text,
  "banExpires"       timestamptz,
  demostracion       boolean,
  "deBaja"           boolean
);

create table if not exists identidad."session" (
  id               text primary key,
  "expiresAt"      timestamptz not null,
  token            text not null unique,
  "createdAt"      timestamptz not null,
  "updatedAt"      timestamptz not null,
  "ipAddress"      text,
  "userAgent"      text,
  "userId"         text not null references identidad."user" (id) on delete cascade,
  "impersonatedBy" text
);

create table if not exists identidad.account (
  id                       text primary key,
  "accountId"              text not null,
  "providerId"             text not null,
  "userId"                 text not null references identidad."user" (id) on delete cascade,
  "accessToken"            text,
  "refreshToken"           text,
  "idToken"                text,
  "accessTokenExpiresAt"   timestamptz,
  "refreshTokenExpiresAt"  timestamptz,
  scope                    text,
  password                 text,
  "createdAt"              timestamptz not null,
  "updatedAt"              timestamptz not null
);

create table if not exists identidad.verification (
  id           text primary key,
  identifier   text not null,
  value        text not null,
  "expiresAt"  timestamptz not null,
  "createdAt"  timestamptz,
  "updatedAt"  timestamptz
);

create table if not exists identidad."twoFactor" (
  id                         text primary key,
  secret                     text not null,
  "backupCodes"              text not null,
  "userId"                   text not null references identidad."user" (id),
  verified                   boolean,
  "failedVerificationCount"  integer,
  "lockedUntil"              timestamptz
);
