import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthApi, type AuthState } from '../auth/auth.service';
import { enterGuestMode, exitGuestMode } from '../auth/guest-mode';
import { COMMUNICATION_SESSION } from '../communication/communication';
import { DevGatewayAccessError, DevGatewayConsentError } from '../debug/dev-gateway-session';
import { ToastService } from '../ui/toast.service';
import { SyncEngine, type SyncStatus } from './sync-engine';
import { SyncStatusComponent } from './sync-status.component';

describe('SyncStatusComponent', () => {
  it('connects the gateway session and syncs when paused while AuthApi is already signed-in', async () => {
    const authState = signal<AuthState>('signed-in');
    const syncStatus = signal<SyncStatus>('paused');
    const gatewayAccount = signal<string | null>(null);
    const authReconnect = vi.fn().mockResolvedValue(undefined);
    const gatewayConnect = vi.fn().mockImplementation(async () => {
      gatewayAccount.set('acc-1');
    });
    const syncNow = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [
        { provide: AuthApi, useValue: { state: authState, reconnect: authReconnect } },
        { provide: SyncEngine, useValue: { status: syncStatus, syncNow } },
        {
          provide: COMMUNICATION_SESSION,
          useValue: { accountId: gatewayAccount, connect: gatewayConnect, request: vi.fn() },
        },
      ],
    });

    const fixture = TestBed.createComponent(SyncStatusComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button.status') as HTMLButtonElement;
    expect(button).toBeTruthy();

    button.click();
    await fixture.whenStable();

    expect(authReconnect).not.toHaveBeenCalled();
    expect(gatewayConnect).toHaveBeenCalledOnce();
    expect(syncNow).toHaveBeenCalledOnce();
  });

  it('shows non-actionable connecting state while gateway session is connecting on startup', () => {
    const syncStatus = signal<SyncStatus>('paused');
    const gatewayAccount = signal<string | null>(null);
    const gatewayConnecting = signal(true);

    TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [
        { provide: AuthApi, useValue: { state: signal<AuthState>('signed-in'), reconnect: vi.fn() } },
        { provide: SyncEngine, useValue: { status: syncStatus, syncNow: vi.fn() } },
        {
          provide: COMMUNICATION_SESSION,
          useValue: { accountId: gatewayAccount, connecting: gatewayConnecting, request: vi.fn() },
        },
      ],
    });

    const fixture = TestBed.createComponent(SyncStatusComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('button.status')).toBeNull();
    const status = fixture.nativeElement.querySelector('p.status[data-status="connecting"]') as HTMLElement;
    expect(status).toBeTruthy();

    gatewayConnecting.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('button.status[data-status="paused"]')).toBeTruthy();
  });

  it('connects the gateway session directly without legacy reconnect when AuthApi is expired', async () => {
    const authState = signal<AuthState>('expired');
    const syncStatus = signal<SyncStatus>('paused');
    const gatewayAccount = signal<string | null>(null);
    const authReconnect = vi.fn().mockResolvedValue(undefined);
    const gatewayConnect = vi.fn().mockImplementation(async () => {
      gatewayAccount.set('acc-1');
    });
    const syncNow = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [
        { provide: AuthApi, useValue: { state: authState, reconnect: authReconnect } },
        { provide: SyncEngine, useValue: { status: syncStatus, syncNow } },
        {
          provide: COMMUNICATION_SESSION,
          useValue: { accountId: gatewayAccount, connect: gatewayConnect, request: vi.fn() },
        },
      ],
    });

    const fixture = TestBed.createComponent(SyncStatusComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button.status') as HTMLButtonElement;
    button.click();
    await fixture.whenStable();

    expect(authReconnect).not.toHaveBeenCalled();
    expect(gatewayConnect).toHaveBeenCalledOnce();
    expect(syncNow).toHaveBeenCalledOnce();
  });

  it('shows Cloudflare Access guidance toast when gateway reconnect fails with DevGatewayAccessError', async () => {
    const toastShow = vi.fn();
    TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [
        { provide: AuthApi, useValue: { state: signal<AuthState>('signed-in'), reconnect: vi.fn() } },
        { provide: SyncEngine, useValue: { status: signal<SyncStatus>('paused'), syncNow: vi.fn() } },
        { provide: ToastService, useValue: { show: toastShow } },
        {
          provide: COMMUNICATION_SESSION,
          useValue: {
            accountId: signal<string | null>(null),
            connect: vi.fn().mockRejectedValue(new DevGatewayAccessError()),
            request: vi.fn(),
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(SyncStatusComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button.status') as HTMLButtonElement;
    button.click();
    await fixture.whenStable();

    expect(toastShow).toHaveBeenCalledOnce();
    expect(toastShow.mock.calls[0][0]).toContain('Cloudflare Access');
  });

  it('shows Drive permission guidance toast when gateway reconnect fails with DevGatewayConsentError', async () => {
    const toastShow = vi.fn();
    TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [
        { provide: AuthApi, useValue: { state: signal<AuthState>('signed-in'), reconnect: vi.fn() } },
        { provide: SyncEngine, useValue: { status: signal<SyncStatus>('paused'), syncNow: vi.fn() } },
        { provide: ToastService, useValue: { show: toastShow } },
        {
          provide: COMMUNICATION_SESSION,
          useValue: {
            accountId: signal<string | null>(null),
            connect: vi.fn().mockRejectedValue(new DevGatewayConsentError()),
            request: vi.fn(),
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(SyncStatusComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button.status') as HTMLButtonElement;
    button.click();
    await fixture.whenStable();

    expect(toastShow).toHaveBeenCalledOnce();
    expect(toastShow.mock.calls[0][0]).toContain('Drive');
  });

  it('shows a local-only sign-in button when in Guest Mode', () => {
    enterGuestMode();
    try {
      TestBed.configureTestingModule({
        imports: [SyncStatusComponent],
        providers: [
          { provide: AuthApi, useValue: { state: signal<AuthState>('signed-out'), signIn: vi.fn(), reconnect: vi.fn() } },
          { provide: SyncEngine, useValue: { status: signal<SyncStatus>('paused'), syncNow: vi.fn() } },
        ],
      });
      const fixture = TestBed.createComponent(SyncStatusComponent);
      fixture.detectChanges();
      const btn = fixture.nativeElement.querySelector('[data-testid="guest-sign-in"]') as HTMLButtonElement;
      expect(btn).not.toBeNull();
      expect(btn.getAttribute('data-status')).toBe('local');
    } finally {
      exitGuestMode();
    }
  });
});
