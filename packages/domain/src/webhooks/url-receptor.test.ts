import { describe, expect, it } from 'vitest';
import { clasificarIp, validarUrlReceptor } from './url-receptor.js';

describe('validarUrlReceptor (D-114, FR-020)', () => {
  it('acepta una URL https con host público, puerto y ruta', () => {
    const r = validarUrlReceptor('https://integrador.example:8443/receptor?x=1');
    expect(r).toMatchObject({ ok: true, host: 'integrador.example', puerto: 8443, ip: null });
  });

  it('puerto por defecto es null', () => {
    const r = validarUrlReceptor('https://integrador.example/r');
    expect(r).toMatchObject({ ok: true, puerto: null });
  });

  it.each([
    ['http://integrador.example/r', 'solo_https'],
    ['ftp://integrador.example/r', 'solo_https'],
    ['integrador.example/r', 'url_invalida'],
    ['https://usuario@integrador.example/r', 'credenciales_en_url'],
    ['https://usuario:clave@integrador.example/r', 'credenciales_en_url'],
    ['https://:clave@integrador.example/r', 'credenciales_en_url'],
    ['https://integrador.example/r#parte', 'fragmento'],
    ['https://integrador.example/r#', 'fragmento'],
    ['https://', 'host_vacio'],
    ['https:///r', 'host_vacio'],
    ['https://:443/r', 'host_vacio'],
    ['https://localhost/r', 'host_no_permitido'],
    ['https://api.localhost/r', 'host_no_permitido'],
  ])('rechaza %s con %s', (url, motivo) => {
    expect(validarUrlReceptor(url)).toEqual({ ok: false, motivo });
  });

  it('rechaza más de 2048 caracteres y acepta exactamente 2048', () => {
    const base = 'https://integrador.example/';
    expect(validarUrlReceptor(base + 'a'.repeat(2048 - base.length)).ok).toBe(true);
    expect(validarUrlReceptor(base + 'a'.repeat(2049 - base.length))).toEqual({
      ok: false,
      motivo: 'demasiado_larga',
    });
  });

  it('una IP literal en la URL se clasifica igual', () => {
    expect(validarUrlReceptor('https://10.0.0.1/r')).toEqual({
      ok: false,
      motivo: 'ip_no_permitida',
    });
    expect(validarUrlReceptor('https://169.254.169.254/latest')).toEqual({
      ok: false,
      motivo: 'ip_no_permitida',
    });
    expect(validarUrlReceptor('https://[fd00:ec2::254]/')).toEqual({
      ok: false,
      motivo: 'ip_no_permitida',
    });
    expect(validarUrlReceptor('https://[::ffff:10.0.0.1]/')).toEqual({
      ok: false,
      motivo: 'ip_no_permitida',
    });
    expect(validarUrlReceptor('https://93.184.216.34:444/r')).toMatchObject({
      ok: true,
      ip: '93.184.216.34',
      puerto: 444,
    });
    expect(validarUrlReceptor('https://[2606:4700:4700::1111]/r')).toMatchObject({
      ok: true,
      ip: '2606:4700:4700::1111',
    });
  });

  it('formas alternativas de escribir 127.0.0.1 no esquivan la regla', () => {
    for (const host of ['2130706433', '0x7f.0.0.1', '017700000001', '127.1']) {
      expect(validarUrlReceptor(`https://${host}/r`)).toEqual({
        ok: false,
        motivo: 'ip_no_permitida',
      });
    }
  });
});

describe('clasificarIp (D-114, FR-020)', () => {
  it.each([
    ['0.0.0.0', 'esta_red'],
    ['0.1.2.3', 'esta_red'],
    ['10.0.0.1', 'privada'],
    ['10.255.255.255', 'privada'],
    ['100.64.0.1', 'compartida'],
    ['100.127.255.255', 'compartida'],
    ['127.0.0.1', 'loopback'],
    ['127.255.255.254', 'loopback'],
    ['169.254.0.1', 'enlace_local'],
    ['169.254.169.254', 'enlace_local'],
    ['172.16.0.1', 'privada'],
    ['172.31.255.255', 'privada'],
    ['192.0.0.8', 'reservada'],
    ['192.0.2.10', 'documentacion'],
    ['192.168.1.1', 'privada'],
    ['198.18.0.1', 'pruebas_red'],
    ['198.19.255.255', 'pruebas_red'],
    ['198.51.100.7', 'documentacion'],
    ['203.0.113.9', 'documentacion'],
    ['224.0.0.1', 'multicast'],
    ['239.255.255.255', 'multicast'],
    ['240.0.0.1', 'reservada'],
    ['255.255.255.254', 'reservada'],
    ['255.255.255.255', 'difusion'],
  ])('IPv4 %s es %s', (ip, motivo) => {
    expect(clasificarIp(ip)).toBe(motivo);
  });

  it.each([
    '1.1.1.1',
    '8.8.8.8',
    '93.184.216.34',
    '172.15.255.255',
    '172.32.0.1',
    '100.63.255.255',
    '100.128.0.1',
    '198.17.255.255',
    '198.20.0.1',
    '11.0.0.1',
    '192.0.1.1',
    '192.169.0.1',
  ])('IPv4 %s es pública', (ip) => {
    expect(clasificarIp(ip)).toBe('publica');
  });

  it.each([
    ['::', 'no_especificada'],
    ['::1', 'loopback'],
    ['fc00::1', 'unica_local'],
    ['fd00:ec2::254', 'unica_local'],
    ['fdff:ffff::1', 'unica_local'],
    ['fe80::1', 'enlace_local'],
    ['febf::1', 'enlace_local'],
    ['ff02::1', 'multicast'],
    ['2001:db8::1', 'documentacion'],
    ['2001:0db8:ffff::1', 'documentacion'],
    ['100::1', 'descarte'],
    ['100::ffff', 'descarte'],
  ])('IPv6 %s es %s', (ip, motivo) => {
    expect(clasificarIp(ip)).toBe(motivo);
  });

  it('las formas que esconden una IPv4 se reducen y se vuelven a clasificar', () => {
    expect(clasificarIp('::ffff:10.0.0.1')).toBe('privada');
    expect(clasificarIp('::ffff:a00:1')).toBe('privada');
    expect(clasificarIp('::ffff:127.0.0.1')).toBe('loopback');
    expect(clasificarIp('::ffff:169.254.169.254')).toBe('enlace_local');
    expect(clasificarIp('64:ff9b::a00:1')).toBe('privada');
    expect(clasificarIp('64:ff9b::7f00:1')).toBe('loopback');
    expect(clasificarIp('2002:0a00:0001::')).toBe('privada');
    expect(clasificarIp('2002:7f00:1::1')).toBe('loopback');
    expect(clasificarIp('::10.0.0.1')).toBe('privada');
    // Con IPv4 pública escondida, es pública.
    expect(clasificarIp('::ffff:8.8.8.8')).toBe('publica');
    expect(clasificarIp('64:ff9b::808:808')).toBe('publica');
    expect(clasificarIp('2002:0808:0808::1')).toBe('publica');
  });

  it('acepta IPv6 pública, en cualquier forma de escritura', () => {
    expect(clasificarIp('2606:4700:4700::1111')).toBe('publica');
    expect(clasificarIp('2606:4700:4700:0:0:0:0:1111')).toBe('publica');
    expect(clasificarIp('2606:4700:4700:0000:0000:0000:0000:1111')).toBe('publica');
    expect(clasificarIp('2A00:1450:4001:81B::200E')).toBe('publica');
  });

  it('lo que no es una IP no es pública', () => {
    for (const x of [
      '',
      'abc',
      '1.2.3',
      '1.2.3.4.5',
      '256.1.1.1',
      '01.2.3.4',
      '1.2.3.-4',
      '::g',
      ':::',
      '1::2::3',
      '1:2:3:4:5:6:7:8:9',
      'fe80::1%eth0',
      '[::1]',
      ' 8.8.8.8',
      '8.8.8.8 ',
      '1.2.3.4/8',
    ])
      expect(clasificarIp(x), x).toBe('formato_invalido');
  });
});
