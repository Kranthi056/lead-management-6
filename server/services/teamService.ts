import { leadRepository } from '../repositories/leadRepository.ts';
import { teamRepository, toTeamMemberDTO, type TeamMemberDTO } from '../repositories/teamRepository.ts';
import { todayInTimezone } from '../lib/businessRules.ts';
import { settingsService } from './settingsService.ts';
import { auditService } from './auditService.ts';
import type { PublicUserDTO } from './authService.ts';

const CLOSED_STATUSES = new Set(['Won', 'Not interested', 'Invalid']);

export const teamService = {
  async listMembers(): Promise<TeamMemberDTO[]> {
    const rows = await teamRepository.findAll();
    return rows.map(toTeamMemberDTO);
  },

  async saveMember(
    input: {
      id?: string;
      name: string;
      role?: string;
      products?: string;
      active?: boolean;
      phone?: string;
      email?: string;
      joined?: string;
    },
    actor?: PublicUserDTO,
    ipAddress = '',
  ): Promise<{ member: TeamMemberDTO; renamedLeads: number }> {
    const name = input.name.trim();
    if (!name) {
      throw new Error('Enter a name.');
    }

    const existing = await teamRepository.findAll();
    const conflict = existing.find(
      (m) => m.name.toLowerCase() === name.toLowerCase() && m.id !== (input.id || ''),
    );
    if (conflict) {
      throw new Error('Someone with this name is already on the team.');
    }

    if (input.id) {
      const prev = await teamRepository.findById(input.id);
      if (!prev) throw new Error('Team member not found.');
      const updated = await teamRepository.update(input.id, {
        name,
        role: input.role || prev.role,
        products: input.products ?? prev.products,
        active: input.active ?? prev.active,
        phone: input.phone ?? prev.phone,
        email: input.email ?? prev.email,
        joined: input.joined ?? prev.joined,
      });

      let renamedLeads = 0;
      if (prev.name !== name) {
        renamedLeads = await leadRepository.renameOwner(prev.name, name, updated.id);
      }

      if (actor) {
        await auditService.log({
          event: 'team_member_updated',
          module: 'team',
          recordId: updated.id,
          actorUserId: actor.id,
          actorEmail: actor.email,
          previousValue: { name: prev.name, role: prev.role, active: prev.active },
          newValue: { name: updated.name, role: updated.role, active: updated.active, renamedLeads },
          ipAddress,
        });
      }

      return { member: toTeamMemberDTO(updated), renamedLeads };
    }

    const tz = await settingsService.getTimezone();
    const id = `T${Date.now().toString(36)}`;
    const created = await teamRepository.create({
      id,
      name,
      role: input.role || 'Executive',
      products: input.products || '',
      active: input.active ?? true,
      phone: input.phone || '',
      email: input.email || '',
      joined: input.joined || todayInTimezone(tz),
    });

    if (actor) {
      await auditService.log({
        event: 'team_member_created',
        module: 'team',
        recordId: created.id,
        actorUserId: actor.id,
        actorEmail: actor.email,
        newValue: { name: created.name, role: created.role, active: created.active },
        ipAddress,
      });
    }

    return { member: toTeamMemberDTO(created), renamedLeads: 0 };
  },

  async handoverOpenLeads(
    memberId: string,
    toName: string,
    actorName: string,
    actor?: PublicUserDTO,
    ipAddress = '',
  ): Promise<number> {
    const member = await teamRepository.findById(memberId);
    if (!member) throw new Error('Team member not found.');
    const target = toName.trim();
    if (!target) throw new Error('Choose who takes over.');

    const allLeads = await leadRepository.findAll({ ownerName: member.name });
    const toMove = allLeads.filter((l) => !CLOSED_STATUSES.has(l.status));
    const tz = await settingsService.getTimezone();
    const today = todayInTimezone(tz);
    let count = 0;
    for (const l of toMove) {
      await leadRepository.update(
        l.id,
        { owner: target },
        [
          {
            at: today,
            by: actor?.name || actorName || '',
            ch: '',
            text: `Handed over from ${member.name} to ${target}`,
          },
        ],
      );
      count++;
    }

    if (actor) {
      await auditService.log({
        event: 'team_leads_handed_over',
        module: 'team',
        recordId: memberId,
        actorUserId: actor.id,
        actorEmail: actor.email,
        previousValue: { owner: member.name },
        newValue: { owner: target, leadsMoved: count },
        ipAddress,
      });
    }

    return count;
  },
};
