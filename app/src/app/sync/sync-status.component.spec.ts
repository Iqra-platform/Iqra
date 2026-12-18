import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthApi, type AuthState } from '../auth/auth.service';
import { COMMUNICATION_SESSION } from '../communication/communication';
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
});
