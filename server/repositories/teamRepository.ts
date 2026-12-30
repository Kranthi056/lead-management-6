import type { TeamMember } from '@prisma/client';
import { prisma } from '../lib/prisma.ts';

export interface TeamMemberDTO {
  id: string;
  name: string;
  role: string;
  products: string;
  active: boolean;
  phone: string;
  email: string;
  joined: string;
  updatedAt: string;
}

export function toTeamMemberDTO(m: TeamMember): TeamMemberDTO {
  return {
    id: m.id,
    name: m.name,
    role: m.role,
    products: m.products,
    active: m.active,
    phone: m.phone,
    email: m.email,
    joined: m.joined,
    updatedAt: m.updatedAt.toISOString(),
  };
}

export const teamRepository = {
  async findAll(): Promise<TeamMember[]> {
    return prisma.teamMember.findMany({
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
  },

  async findById(id: string): Promise<TeamMember | null> {
    return prisma.teamMember.findUnique({ where: { id } });
  },

  async findByName(name: string): Promise<TeamMember | null> {
    return prisma.teamMember.findFirst({
      where: { name },
    });
  },

  async create(data: {
    id: string;
    name: string;
    role: string;
    products: string;
    active: boolean;
    phone: string;
    email: string;
    joined: string;
  }): Promise<TeamMember> {
    return prisma.teamMember.create({ data });
  },

  async update(
    id: string,
    data: Partial<{
      name: string;
      role: string;
      products: string;
      active: boolean;
      phone: string;
      email: string;
      joined: string;
    }>,
  ): Promise<TeamMember> {
    return prisma.teamMember.update({
      where: { id },
      data,
    });
  },
};
